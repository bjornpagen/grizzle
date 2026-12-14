||| A stored derived relation's maintenance in one write, as statements: its delta (the region's telescoping sum, every
||| term over the write's change tables and the base relations' old or new state) applied by the keyed kernel, and the
||| check of the delta equation (stored = recomputed) a verifying run states in the same transaction.
|||
||| A write function numbers each relation it changes and fills its change tables (`dp_<n>`, the rows it added;
||| `dm_<n>`, the rows it removed, an update's old row in `dm` and new row in `dp`) across its statements. Maintenance
||| consolidates them per row, so a row added then removed in one call is no change. A relation's old state is its new
||| state less the rows the call added, by key, plus the rows it removed.
module Grizzle.Analysis.Storage.Maintain

import Data.List
import Data.List1
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Logical.Sql
import Grizzle.Analysis.Delta.Shape
import Grizzle.Analysis.Delta.Term
import Grizzle.Analysis.Storage.Region
import Grizzle.Analysis.Storage

%default total

||| The write function's number of each relation it changes, and how its change is read: the rows it added (`dp_<n>`)
||| or removed (`dm_<n>`) as a FROM item of the given alias, with the relation's columns (a temporary table, or an
||| array of the table's row type unnested).
public export
record ChangeTables where
  constructor MkChangeTables
  numbers : List (QualName, Bits32)
  readChange : DeltaSign -> Bits32 -> SqlIdent -> FromItem

ice : String -> Either Ice a
ice m = Left (MkIce ("Storage.Maintain: " ++ m))

list1 : String -> List a -> Either Ice (List1 a)
list1 what [] = ice ("no " ++ what)
list1 _ (x :: xs) = Right (x ::: xs)

spelled : Outcome a -> Either Ice a
spelled (Done a) = Right a
spelled (Internal i) = Left i
spelled (Refused _) = ice "a term of an admitted region was refused its spelling"

------------------------------------------------------------------------------------------------------------------------
-- Names and small terms
------------------------------------------------------------------------------------------------------------------------

weight : SqlIdent
weight = spell (FenceColumn 0)

cteName : Nat -> SqlIdent
cteName k = spell (SubplanName (cast k))

alias : Nat -> SqlIdent
alias k = spell (LowerAlias (cast k))

lit : Integer -> SqlExpr NotNull
lit = ELit . LitInt

conj : List (SqlExpr NotNull) -> SqlExpr NotNull
conj [] = ELit (LitBool True)
conj (e :: es) = foldl (EBinOp OpAnd) e es

||| Columns `cols` equal in two rows.
sameCols : SqlIdent -> SqlIdent -> List SqlIdent -> SqlExpr NotNull
sameCols a b cols = conj (map (\c => EBinOp OpEq (ECol a c) (ECol b c)) cols)

columnsOf : CatalogRender -> Heading -> List SqlIdent
columnsOf cat h = map (catAttribute cat . attributeName) (attributes h)

keyColumns : CatalogRender -> Heading -> NonEmpty (NonEmpty Nat) -> List SqlIdent
keyColumns cat h (MkNonEmpty pk _) =
  map snd (filter (\c => elem (fst c) (neToList pk)) (zip [0 .. length (attributes h)] (columnsOf cat h)))

select : List1 SelectItem -> List FromItem -> SqlExpr NotNull -> SelectCore
select items from cond = MkSelectCore SelectAll items from (WhereExpr cond) [] NoHaving

stmt : List Cte -> SelectBody -> SelectStmt
stmt ctes body = MkSelectStmt False ctes body [] NoLimit NoOffset NoRowLock

colItems : SqlIdent -> List SqlIdent -> List SelectItem
colItems a = map (\c => SelectExpr (ECol a c) (Labelled c))

exists : SqlIdent -> SqlIdent -> SqlExpr NotNull -> SqlExpr NotNull
exists cte a cond = EExists (stmt [] (BodySingle (select (SelectExpr (lit 1) DerivedLabel ::: []) [FromCte cte a] cond)))

notExists : SqlIdent -> SqlIdent -> SqlExpr NotNull -> SqlExpr NotNull
notExists cte a cond =
  ENotExists (stmt [] (BodySingle (select (SelectExpr (lit 1) DerivedLabel ::: []) [FromCte cte a] cond)))

------------------------------------------------------------------------------------------------------------------------
-- Each changed relation's consolidated change and old state
------------------------------------------------------------------------------------------------------------------------

||| A relation the delta reads changed or old: its atom, its change tables' number, and its change's CTE number.
record Changed where
  constructor MkChanged
  atom : RegionAtom
  number : Bits32
  changeCte : Nat

||| `n`: the rows of the relation's change, each with its net weight (+1 added, -1 removed), none of weight 0.
changeCteOf : CatalogRender -> ChangeTables -> Changed -> Either Ice Cte
changeCteOf cat tables c = do
  let cols = columnsOf cat c.atom.heading
      a = alias 0
  added <- list1 "column" (colItems a cols ++ [SelectExpr (lit 1) (Labelled weight)])
  removed <- list1 "column" (colItems a cols ++ [SelectExpr (lit (-1)) (Labelled weight)])
  items <- list1 "column" (colItems a cols ++ [SelectExpr (EAggGrouped (AggUnary AggSum False (ECol a weight) [])) (Labelled weight)])
  let arms = stmt [] (BodyUnionAll (MkSelectCore SelectAll added [tables.readChange DeltaPlus c.number a] NoWhere [] NoHaving)
                                   (MkSelectCore SelectAll removed [tables.readChange DeltaMinus c.number a] NoWhere [] NoHaving ::: []))
      net = EBinOp OpNeq (EAggGrouped (AggUnary AggSum False (ECol a weight) [])) (lit 0)
  Right (MkCte (cteName c.changeCte) [] CteDefault
           (BodySelect (stmt [] (BodySingle (MkSelectCore SelectAll items [FromSubquery False arms a] NoWhere
                                                          (map (ECol a) cols) (HavingExpr net))))))

||| The relation before the write, its rows less the ones the write added (by key) plus the ones it removed: a subquery
||| at each use, which PostgreSQL pulls up into its reader (a UNION ALL of simple queries), so a term's join seeks it
||| by the term's equalities. Shared as a CTE it would be materialized whole, a scan of the relation per write.
oldStateOf : CatalogRender -> Changed -> (r : SqlIdent) -> (n : SqlIdent) -> Either Ice SelectStmt
oldStateOf cat c r n = do
  let cols = columnsOf cat c.atom.heading
      keyCols = keyColumns cat c.atom.heading c.atom.keys
  kept <- list1 "column" (colItems r cols)
  back <- list1 "column" (colItems n cols)
  let added = conj [EBinOp OpGt (ECol n weight) (lit 0), sameCols n r keyCols]
      stays = select kept [FromTable (catTable cat c.atom.rel) r] (notExists (cteName c.changeCte) n added)
      returns = select back [FromCte (cteName c.changeCte) n] (EBinOp OpLt (ECol n weight) (lit 0))
  Right (stmt [] (BodyUnionAll stays (returns ::: [])))

------------------------------------------------------------------------------------------------------------------------
-- The delta's terms
------------------------------------------------------------------------------------------------------------------------

||| How one atom is read in one term.
data AtomState = Changing Changed | OldState Changed | NewState

||| A region's terms spelled under one reading per atom: the head's columns (labelled as the stored relation's) and, for
||| a term, its weight; aliases from `base`.
regionCore : SqlRender -> List SqlIdent -> Region hd -> Nat -> List AtomState -> (SqlIdent -> SqlExpr NotNull)
          -> Lookup Sign -> Either Ice SelectCore
regionCore r cols (MkRegion as _ sel proj _) base states weightOf sign = do
  let atoms = neToList as
      aliases = map (\i => alias (base + i)) [0 .. minus (length atoms) 1]
      rendered = foldl (\acc, ah => underAtom acc (fst ah) (snd ah).heading) r (zip aliases atoms)
  from <- traverse fromOf (zip aliases (zip atoms states))
  conds <- traverse (\e => spelled (exprSql rendered e)) sel
  heads <- projSql rendered proj
  weightItems <- weighted (zip aliases states)
  items <- list1 "column" (zipWith (\c, e => SelectExpr e (Labelled c)) cols heads ++ weightItems)
  Right (select items from (conj conds))
  where
    fromOf : (SqlIdent, RegionAtom, AtomState) -> Either Ice FromItem
    fromOf (a, _, Changing c) = Right (FromCte (cteName c.changeCte) a)
    -- The old state's own aliases follow the term's, so no alias repeats within the term.
    fromOf (a, _, OldState c) =
      map (\q => FromSubquery False q a)
          (oldStateOf (catalogue r) c (alias (base + length (neToList as))) (alias (S (base + length (neToList as)))))
    fromOf (a, atom, NewState) = Right (FromTable (catTable (catalogue r) atom.rel) a)

    projSql : SqlRender -> Proj ctx fs -> Either Ice (List (SqlExpr NotNull))
    projSql _ ProjNil = Right []
    projSql rr (ProjCons e rest) = do
      x <- spelled (exprSql rr e)
      xs <- projSql rr rest
      Right (x :: xs)

    weighted : List (SqlIdent, AtomState) -> Either Ice (List SelectItem)
    weighted states' = case sign of
      Missing => Right []
      Found s => case filter (\x => case snd x of { Changing _ => True; _ => False }) states' of
        [(a, _)] => Right [SelectExpr (case s of { Plus => weightOf a; Minus => EUnOp OpNeg (weightOf a) })
                                      (Labelled weight)]
        _ => ice "a term changes other than one atom"

||| The atoms a delta reads changed or old: those its terms change, or read before a change.
atomsRead : Region hd -> Delta -> List RegionAtom
atomsRead (MkRegion as _ _ _ _) d =
  let positions = concatMap (\t => t.at :: t.old) (neToList d.root) in
  map snd (filter (\ia => elem (leafOf (fst ia)) positions) (zip [0 .. length (neToList as)] (neToList as)))

||| The relations whose change a stored relation's maintenance in one write reads: the write captures exactly these.
export
changesRead : MaintainedRelation -> Delta -> List QualName
changesRead m d = nub (map (.rel) (atomsRead m.region d))

||| Each relation the delta reads changed or old, numbered for its CTEs; one the write does not number is the engine's
||| bug.
changedIn : ChangeTables -> Region hd -> Delta -> Either Ice (List Changed)
changedIn tables region d = number 0 (nubBy (\a, b => a.rel == b.rel) (atomsRead region d))
  where
    number : Nat -> List RegionAtom -> Either Ice (List Changed)
    number _ [] = Right []
    number k (a :: rest) = case findFirst (\x => fst x == a.rel) tables.numbers of
      Found (_, n) => map (MkChanged a n k ::) (number (S k) rest)
      Missing => ice ("the delta reads " ++ a.rel.name ++ " changed, which the write does not number")

||| How each atom of the region is read in one term.
statesOf : List Changed -> Region hd -> DeltaTerm -> Either Ice (List AtomState)
statesOf changed (MkRegion as _ _ _ _) t = traverse stateOf (zip [0 .. minus (length (neToList as)) 1] (neToList as))
  where
    changedRel : RegionAtom -> Either Ice Changed
    changedRel a = case findFirst (\c => c.atom.rel == a.rel) changed of
      Found c => Right c
      Missing => ice ("the delta reads " ++ a.rel.name ++ " changed, which the write does not number")

    stateOf : (Nat, RegionAtom) -> Either Ice AtomState
    stateOf (i, a) =
      if leafOf i == t.at then map Changing (changedRel a)
      else if elem (leafOf i) t.old then map OldState (changedRel a)
      else Right NewState

------------------------------------------------------------------------------------------------------------------------
-- The statement
------------------------------------------------------------------------------------------------------------------------

||| The maintenance of a stored relation in one write: the consolidated delta `d`, then the keyed kernel (delete the
||| keys only removed, update the keys removed and added, insert the keys only added), one statement. Unchanged rows
||| are never written.
maintenanceCore : SqlRender -> ChangeTables -> (stored : QualIdent) -> MaintainedRelation -> Delta
               -> Either Ice InsertStmt
maintenanceCore r tables stored m d = do
  when' (not (isNil d.blocks)) "a keyed region's delta has a block"
  when' (not (isNil d.rules)) "a keyed region's delta has a non-linear rule"
  when' (any (\t => not (isNil t.edits)) (neToList d.root)) "a keyed region's term edits a union or an antijoin"
  let cat = catalogue r
      cols = columnsOf cat m.heading
      -- The stored rows are keyed by the key the region proves (`Region.key`), never by a declared key on trust.
      keyCols = keyColumns cat m.heading (MkNonEmpty m.region.key [])
      nonKey = filter (\c => not (elem c keyCols)) cols
      atoms = length (neToList m.region.atoms)
      terms = neToList d.root
  changed <- changedIn tables m.region d
  changeCtes <- traverse (changeCteOf cat tables) changed
  cores <- traverse (\it => do
             states <- statesOf changed m.region (snd it)
             regionCore r cols m.region (4 + fst it * (atoms + 2)) states (\a => ECol a weight) (Found (snd it).sign))
           (zip [0 .. length terms] terms)
  allCores <- list1 "term" cores
  let dName = cteName (length changed)
      t = alias 0
      x = alias 1
      e = alias 2
      termsAlias = alias 3
      termsBody = stmt [] (case allCores of { (c ::: cs) => case cs of { [] => BodySingle c; (c2 :: rest) => BodyUnionAll c (c2 ::: rest) } })
      sumW = EAggGrouped (AggUnary AggSum False (ECol termsAlias weight) [])
  dItems <- list1 "column" (colItems termsAlias cols ++ [SelectExpr sumW (Labelled weight)])
  let dCte = MkCte dName [] CteMaterialized
               (BodySelect (stmt [] (BodySingle (MkSelectCore SelectAll dItems [FromSubquery False termsBody termsAlias] NoWhere
                                                              (map (ECol termsAlias) cols) (HavingExpr (EBinOp OpNeq sumW (lit 0)))))))
      signed = \op => EBinOp op (ECol x weight) (lit 0)
      otherSign = \op => exists dName e (conj [EBinOp op (ECol e weight) (lit 0), sameCols e x keyCols])
      noOtherSign = \op => notExists dName e (conj [EBinOp op (ECol e weight) (lit 0), sameCols e x keyCols])
      removed = MkCte (cteName (S (length changed))) [] CteDefault
                  (BodyDelete (MkDeleteStmt [] stored t [FromCte dName x]
                                 (DmlWhereExpr (conj [signed OpLt, sameCols x t keyCols, noOtherSign OpGt])) NoRowsReturned))
      updated = case nonKey of
        [] => []
        (c :: cs) => [MkCte (cteName (2 + length changed)) [] CteDefault
                        (BodyUpdate (MkUpdateStmt [] stored t (map (\k => MkSetAssign k (ECol x k)) (c ::: cs))
                                       [FromCte dName x]
                                       (DmlWhereExpr (conj [signed OpGt, sameCols x t keyCols, otherSign OpLt]))
                                       NoReturning))]
  added <- list1 "column" (colItems x cols)
  insertCols <- list1 "column" cols
  let source = stmt [] (BodySingle (select added [FromCte dName x] (conj [signed OpGt, noOtherSign OpLt])))
  Right (MkInsertStmt (changeCtes ++ [dCte, removed] ++ updated) stored t insertCols (InsertSelect source)
                      NoConflict NoRowsReturned)
  where
    when' : Bool -> String -> Either Ice ()
    when' True m' = ice m'
    when' False _ = Right ()

||| The definition's rows over the current state, labelled as the stored relation's columns: the stored table's
||| backfill at migrate, and the recomputation the delta equation compares against.
definitionCore : SqlRender -> MaintainedRelation -> Either Ice SelectStmt
definitionCore r m = do
  let cols = columnsOf (catalogue r) m.heading
      atoms = length (neToList m.region.atoms)
  core <- regionCore r cols m.region 2 (replicate atoms NewState) (\a => ECol a weight) Missing
  Right (stmt [] (BodySingle core))

||| The delta equation after a write, as one boolean: the stored rows are exactly the definition's rows (a verifying
||| run states it in the write's transaction, after the maintenance).
equationCore : SqlRender -> (stored : QualIdent) -> MaintainedRelation -> Either Ice SelectStmt
equationCore r stored m = do
  let cols = columnsOf (catalogue r) m.heading
      s = alias 0
      q = alias 1
  recompute <- definitionCore r m
  probe <- list1 "column" [SelectExpr (lit 1) DerivedLabel]
  let defined = FromSubquery False recompute q
      storedRows = FromTable stored s
      missing = ENotExists (stmt [] (BodySingle (select probe [storedRows]
                  (ENotExists (stmt [] (BodySingle (select probe [defined] (sameCols q s cols))))))))
      extra = ENotExists (stmt [] (BodySingle (select probe [defined]
                  (ENotExists (stmt [] (BodySingle (select probe [storedRows] (sameCols s q cols))))))))
  Right (stmt [] (BodySingle (MkSelectCore SelectAll (SelectExpr (EBinOp OpAnd missing extra) DerivedLabel ::: []) []
                                          NoWhere [] NoHaving)))

------------------------------------------------------------------------------------------------------------------------
-- The exports, as outcomes (an internal error is the engine's)
------------------------------------------------------------------------------------------------------------------------

outcome : Either Ice a -> Outcome a
outcome (Left i) = Internal i
outcome (Right a) = Done a

||| One write's maintenance of a stored relation (`maintenanceCore`).
export
maintenanceStatement : SqlRender -> ChangeTables -> (stored : QualIdent) -> MaintainedRelation -> Delta
                    -> Outcome InsertStmt
maintenanceStatement r tables stored m d = outcome (maintenanceCore r tables stored m d)

||| The definition's rows over the current state (`definitionCore`): the stored table's backfill.
export
definitionSelect : SqlRender -> MaintainedRelation -> Outcome SelectStmt
definitionSelect r m = outcome (definitionCore r m)

||| The delta equation as one boolean (`equationCore`).
export
equationHolds : SqlRender -> (stored : QualIdent) -> MaintainedRelation -> Outcome SelectStmt
equationHolds r stored m = outcome (equationCore r stored m)
