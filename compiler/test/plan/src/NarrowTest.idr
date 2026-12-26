||| A derived table selects only what its statement reads of it, searched over a box: a table `box.item` of four
||| columns read through one or two fences of each form (a subquery in FROM, a LATERAL subquery under OFFSET 0, a
||| MATERIALIZED WITH entry), each fence passing up every column of what it reads, the statement reading each subset of
||| the four.
|||
||| Sql.Narrow: the statement as written names every column of the table (the missing grant of metis's Testing grader,
||| 42501 at the call); narrowed, it names exactly the columns it reads, binds every alias it names, and is narrowed no
||| further. A fence whose rows an item's absence would change (DISTINCT, a grouping, a set operation), a fence read
||| whole and a WITH entry naming its columns keep every item, and a label a fence orders by stays.
|||
||| Oracle: the specification. PostgreSQL checks SELECT on every column a statement's text names of a table
||| (ExecCheckPermissions over each range table entry's selectedCols), so the columns named are what the role must hold.
module NarrowTest

import Data.List
import Data.List1
import Data.String
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.Scope
import Grizzle.Sql.Narrow
import Grizzle.Sql.Print
import System

%default total

covering
user : String -> IdentName
user s = case identName s of
  IsIdentName u => u
  NotIdentName _ => user "Fallback"

covering
root : RootName
root = user "box"

covering
table : QualIdent
table = spellIn (UserSchema root) (UserRelation (user "item"))

covering
columns : List SqlIdent
columns = map (\n => spell (UserColumn (user n))) ["id", "title", "cost", "engine"]

label : Nat -> SqlIdent
label i = spell (FenceColumn (cast i))

labels : List SqlIdent
labels = map label [0, 1, 2, 3]

||| The table's alias.
g : SqlIdent
g = spell (Alias 0)

||| Fence `k`'s name, and the alias a WITH entry `k` is read under.
fence, entryAlias : Nat -> SqlIdent
fence k = spell (SubplanName (cast k))
entryAlias k = spell (Alias (cast k))

||| How a fence stands in its statement.
data Form = InFrom | InFromLateral | InWith

Show Form where
  show InFrom = "subquery"
  show InFromLateral = "lateral"
  show InWith = "entry"

block : SelectDistinct -> List (SelectItem 0) -> List (FromItem 0) -> List (SqlExpr 0 NotNull) -> SelectCore 0
block distinct items from groupBy =
  let is = case items of
        [] => SelectExpr (ELit (LitInt 1)) DerivedLabel ::: []
        (i :: rest) => i ::: rest
  in MkSelectCore distinct is from NoWhere groupBy NoHaving

select : List (Cte 0) -> List (SelectItem 0) -> List (FromItem 0) -> OffsetClause -> SelectStmt 0
select ctes items from offset = MkSelectStmt ctes (BodySingle (block SelectAll items from [])) [] NoLimit offset

||| Every column of `cols` under `alias`, each passed up under its position's label.
passing : SqlIdent -> List SqlIdent -> List (SelectItem 0)
passing alias cols = zipWith (\i, c => SelectExpr (ECol alias c) (Labelled (label i))) [0, 1, 2, 3] cols

||| The labels at `read` under `alias`.
reading : SqlIdent -> List Nat -> List (SelectItem 0)
reading alias read = map (\i => SelectExpr (ECol alias (label i)) (Labelled (label i))) read

||| What fence `k` reads: the table's columns for the first, the labels of the fence below for the rest.
covering
below : Nat -> List SqlIdent
below Z = columns
below (S _) = labels

||| `depth` subqueries in FROM, one in another: the alias the outermost's rows stand under, and the FROM item.
covering
subqueries : LateralMode -> OffsetClause -> (depth : Nat) -> (SqlIdent, FromItem 0)
subqueries _ _ Z = (g, FromTable (Named table) g)
subqueries mode offset (S k) =
  let (alias, item) = subqueries mode offset k
  in (fence (S k), FromSubquery mode (select [] (passing alias (below k)) [item] offset) (fence (S k)))

||| `depth` WITH entries, each reading the one before: the entries, the alias the last is read under, and the FROM item.
covering
entries : (depth : Nat) -> (List (Cte 0), SqlIdent, FromItem 0)
entries Z = ([], g, FromTable (Named table) g)
entries (S k) =
  let (ctes, alias, item) = entries k
      body = select [] (passing alias (below k)) [item] NoOffset
  in (ctes ++ [MkCte (fence (S k)) [] CteMaterialized (BodySelect body)], entryAlias (S k), FromCte (fence (S k)) (entryAlias (S k)))

||| The statement reading the table's columns at `read` through `depth` fences of one form.
covering
fenced : Form -> (depth : Nat) -> (read : List Nat) -> SelectStmt 0
fenced InFrom depth read = let (alias, item) = subqueries NonLateral NoOffset depth in select [] (reading alias read) [item] NoOffset
fenced InFromLateral depth read = let (alias, item) = subqueries Lateral OffsetFence depth in select [] (reading alias read) [item] NoOffset
fenced InWith depth read = let (ctes, alias, item) = entries depth in select ctes (reading alias read) [item] NoOffset

||| The table's columns a statement names, each once, in order.
covering
named : SelectStmt 0 -> List SqlIdent
named q = sort (nub (concatMap column (usesOfSelect q)))
  where
    column : Use -> List SqlIdent
    column (ReadColumn _ (Stored (Named t)) c) = if t == table then [c] else []
    column _ = []

||| The columns at `read`, each once, in order.
covering
columnsAt : List Nat -> List SqlIdent
columnsAt read = sort (nub (concatMap (\i => take 1 (drop i columns)) read))

subsets : List a -> List (List a)
subsets [] = [[]]
subsets (x :: xs) = let rest = subsets xs in rest ++ map (x ::) rest

||| One fenced statement's failures.
covering
fencedFailures : Form -> Nat -> List Nat -> List String
fencedFailures form depth read =
  let q = fenced form depth read
      n = narrowed q
      want = columnsAt read
      at = show form ++ " depth " ++ show depth ++ " reading " ++ show read ++ ": "
  in (if named q == sort columns then [] else [at ++ "as written it names " ++ show (map identText (named q))])
     ++ (if named n == want then [] else [at ++ "narrowed it names " ++ show (map identText (named n)) ++ " in " ++ printSelect n])
     ++ (if isNil (strayAliases n) then [] else [at ++ "stray aliases in " ++ printSelect n])
     ++ (if printSelect (narrowed n) == printSelect n then [] else [at ++ "narrowed twice differs"])
     ++ (if length want < 4 || printSelect n == printSelect q then [] else [at ++ "a statement reading every column changed"])

||| A fence over the table of one block `core`, the statement reading its first label alone.
covering
over : SelectBody 0 -> List (OrderItem 0) -> SelectStmt 0
over body order =
  select [] (reading (fence 1) [0]) [FromSubquery NonLateral (MkSelectStmt [] body order NoLimit NoOffset) (fence 1)] NoOffset

covering
passed : SelectCore 0
passed = block SelectAll (passing g columns) [FromTable (Named table) g] []

||| `q` narrowed is `q`, else the failure of the case `name`.
whole : String -> SelectStmt 0 -> List String
whole name q = if printSelect (narrowed q) == printSelect q then [] else ["kept " ++ name ++ ": narrowed to " ++ printSelect (narrowed q)]

||| The fences narrowing keeps whole, and the label an ORDER BY reads.
covering
keptFailures : List String
keptFailures =
  let (ctes, alias, item) = entries 1
      listed = case ctes of
        [MkCte n _ m b] => select [MkCte n labels m b] (reading alias [0]) [item] NoOffset
        _ => select ctes (reading alias [0]) [item] NoOffset
      ordered = narrowed (over (BodySingle passed) [MkOrderItem (EUnqualCol (label 1)) SortAsc])
  in whole "DISTINCT" (over (BodySingle (block SelectDistinctAll (passing g columns) [FromTable (Named table) g] [])) [])
     ++ whole "GROUP BY" (over (BodySingle (block SelectAll (passing g columns) [FromTable (Named table) g] (map (ECol g) columns))) [])
     ++ whole "UNION ALL" (over (BodyUnion UnionAll passed (passed ::: [])) [])
     ++ whole "read whole" (select [] [SelectStar] [FromSubquery NonLateral (MkSelectStmt [] (BodySingle passed) [] NoLimit NoOffset) (fence 1)] NoOffset)
     ++ whole "a column list" listed
     ++ (if named ordered == columnsAt [0, 1] then [] else ["an ordered label: narrowed to " ++ printSelect ordered])

covering
main : IO ()
main =
  let failures = concatMap (\form => concatMap (\depth => concatMap (fencedFailures form depth) (subsets [0, 1, 2, 3])) [1, 2])
                   [InFrom, InFromLateral, InWith]
                 ++ keptFailures in
  case failures of
    [] => putStrLn "grizzle-plan-narrow-test: every statement of the box names exactly the columns it reads"
    fs => do traverse_ (\f => putStrLn ("FAIL: " ++ f)) fs
             exitFailure
