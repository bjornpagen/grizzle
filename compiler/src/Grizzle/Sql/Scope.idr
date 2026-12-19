||| Where a statement's aliases are in scope: every alias a column reference names that no FROM scope enclosing the
||| reference binds. PostgreSQL resolves `a.col` in the scopes enclosing the reference only, innermost first
||| (parse_relation.c refnameNamespaceItem, walking ParseState.parentParseState), and refuses any other at parse time,
||| 42P01 "missing FROM-clause entry for table":
||| - a SELECT's select list, WHERE, GROUP BY, HAVING, ORDER BY and LIMIT read its own FROM, then the scopes around it
|||   (a sublink, EXISTS or ARRAY(...), reads its outer rows);
||| - a FROM item reads none of its sibling items, except a LATERAL subquery and a function call, which read the items
|||   to their left; a JOIN's ON reads its own two sides alone;
||| - a WITH entry's body reads the scopes around its statement, never that statement's FROM;
||| - an INSERT's source reads nothing of its target; an UPDATE's or DELETE's SET, WHERE and RETURNING read the target
|||   and its FROM or USING items.
||| Plan.Project types the planner's column references by the printed FROM scope, so a planned statement names none
||| outside it; this is the backstop it is checked by (an internal compiler error, never SQL PostgreSQL refuses).
|||
||| Two passes: a statement is first reduced to what its scoping keeps (Reads: each reference's alias and where each
||| part reads), each function of the reduction taking one argument as Sql.Ast's own walk does, then that tree is read
||| with the scopes it states. The scopes are no argument of the walk over the statement's many types.
module Grizzle.Sql.Scope

import Data.List
import Data.List1
import Data.Vect
import Grizzle.Name
import Grizzle.Sql.Ast

%default total

||| What the scoping of a statement keeps of it.
data Reads : Type where
  ||| Nothing read.
  None : Reads
  ||| `a.col`: the alias a column reference names.
  Ref : SqlIdent -> Reads
  ||| Two parts read in the same scopes.
  Both : Reads -> Reads -> Reads
  ||| A part reading a new innermost scope, the aliases given (a FROM's), and nothing to its left.
  Binds : List SqlIdent -> Reads -> Reads
  ||| A part reading the FROM items to its left as its innermost scope: a LATERAL subquery, a function call in FROM.
  LeftOf : Reads -> Reads
  ||| A FROM list from its first item, nothing to the left of it.
  Fresh : Reads -> Reads
  ||| A FROM item (its aliases, what it reads) and the items after it, which have it to their left.
  Item : List SqlIdent -> Reads -> Reads -> Reads
  ||| `l JOIN r ON on`: its left side (aliases, reads), its right side, which has the left side to its left, and its ON,
  ||| which reads its two sides alone.
  Joined : List SqlIdent -> Reads -> List SqlIdent -> Reads -> Reads -> Reads

||| Lists of aliases joined (one type, so no `++` of Data.Vect is tried).
cat : List SqlIdent -> List SqlIdent -> List SqlIdent
cat xs ys = xs ++ ys

||| The aliases a FROM item binds: its own, or both sides' of a join.
export
aliasesOf : FromItem p -> List SqlIdent
aliasesOf (FromTable _ a) = a :: Nil
aliasesOf (FromCte _ a) = a :: Nil
aliasesOf (FromSubquery _ _ a) = a :: Nil
aliasesOf (FromUnnest _ a _) = a :: Nil
aliasesOf (FromSnapshotXip _ a _) = a :: Nil
aliasesOf (FromOwnedOutside _ a _) = a :: Nil
aliasesOf (FromLargeObjects a _ _) = a :: Nil
aliasesOf (FromInstallerRole a _ _) = a :: Nil
aliasesOf (FromUnadministered _ a _) = a :: Nil
aliasesOf (FromExtensionsAbsent _ a _ _) = a :: Nil
aliasesOf (FromInstalled _ _ a _) = a :: Nil
aliasesOf (FromRowsFrom _ _ a) = a :: Nil
aliasesOf (FromJoin _ l r) = cat (aliasesOf l) (aliasesOf r)

aliasesOfAll : List (FromItem p) -> List SqlIdent
aliasesOfAll [] = Nil
aliasesOfAll (f :: fs) = cat (aliasesOf f) (aliasesOfAll fs)

aliasesOfCore : SelectCore p -> List SqlIdent
aliasesOfCore (MkSelectCore _ _ fr _ _ _) = aliasesOfAll fr

mutual
  rExpr : SqlExpr p n -> Reads
  rExpr (ELit _) = None
  rExpr (EParam _) = None
  rExpr (ECol a _) = Ref a
  rExpr (EUnqualCol _) = None
  rExpr (EVar _) = None
  rExpr EDomainValue = None
  rExpr ESessionUser = None
  rExpr (EExcluded _) = None
  rExpr (EFieldAccess e _) = rExpr e
  rExpr (ESumArm e _) = rExpr e
  rExpr (EUnOp _ e) = rExpr e
  rExpr (EBinOp _ a b) = Both (rExpr a) (rExpr b)
  rExpr (ECast e _) = rExpr e
  rExpr (EFnCall _ as) = rExprs as
  rExpr (ESetConfig _ _ v) = rExpr v
  rExpr (ECurrentSetting _) = None
  rExpr (ECurrentSettingMissingOk _) = None
  rExpr EAggCountStar = None
  rExpr (EAggNullable c) = rAgg c
  rExpr (EAggOfGroup c) = rAgg c
  rExpr (ECoalesce a b) = Both (rExpr a) (rExpr b)
  rExpr (ECase ((c, v) ::: ws) e) = Both (Both (rExpr c) (rExpr v)) (Both (rPairs ws) (rExpr e))
  rExpr (ECaseSimple x ((c, v) ::: ws) e) = Both (rExpr x) (Both (Both (rExpr c) (rExpr v)) (Both (rPairs ws) (rExpr e)))
  rExpr (EArray _ es) = rExprs es
  rExpr (ERow (f ::: fs)) = Both (rExpr f) (rExprs fs)
  rExpr (EArraySubquery q) = rSelect q
  rExpr (EEqAny a b) = Both (rExpr a) (rExpr b)
  rExpr (EInList a (b ::: bs)) = Both (rExpr a) (Both (rExpr b) (rExprs bs))
  rExpr (EBetween a b c) = Both (rExpr a) (Both (rExpr b) (rExpr c))
  rExpr (ELike a b c) = Both (rExpr a) (Both (rExpr b) (rExpr c))
  rExpr (EIsNfc e) = rExpr e
  rExpr (ERunning a ps (MkOrderItem e _ ::: os)) = Both (rRunning a) (Both (rExprs ps) (Both (rExpr e) (rOrder os)))
  rExpr (ERunningBefore a ps (MkOrderItem e _ ::: os)) = Both (rRunning a) (Both (rExprs ps) (Both (rExpr e) (rOrder os)))
  rExpr (EWindow a ps) = Both (rPartition a) (rExprs ps)

  rRunning : RunningAgg p -> Reads
  rRunning RunCount = None
  rRunning (RunSum e) = rExpr e
  rRunning (RunMin e) = rExpr e
  rRunning (RunMax e) = rExpr e
  rRunning (RunFirst e) = rExpr e

  rPartition : PartitionAgg p -> Reads
  rPartition PartCount = None
  rPartition (PartMin e) = rExpr e
  rPartition (PartMax e) = rExpr e
  rPartition (PartBoolOr e) = rExpr e

  rExprs : List (SqlExpr p NotNull) -> Reads
  rExprs [] = None
  rExprs (e :: es) = Both (rExpr e) (rExprs es)

  rExprsV : Vect k (SqlExpr p NotNull) -> Reads
  rExprsV [] = None
  rExprsV (e :: es) = Both (rExpr e) (rExprsV es)

  rPairs : List (SqlExpr p NotNull, SqlExpr p NotNull) -> Reads
  rPairs [] = None
  rPairs ((a, b) :: rest) = Both (Both (rExpr a) (rExpr b)) (rPairs rest)

  rOrder : List (OrderItem p) -> Reads
  rOrder [] = None
  rOrder (MkOrderItem e _ :: rest) = Both (rExpr e) (rOrder rest)

  rAgg : AggCall p -> Reads
  rAgg (AggUnary _ _ a os) = Both (rExpr a) (rOrder os)

  rConj : Conjunct p -> Reads
  rConj (Holds e) = rExpr e
  rConj (ExistsIn q) = rSelect q
  rConj (NotExistsIn q) = rSelect q
  rConj (AtOrPast _ (c ::: cs) q) = Both (rExpr c) (Both (rExprs cs) (rSelect q))

  rConjs : List (Conjunct p) -> Reads
  rConjs [] = None
  rConjs (c :: cs) = Both (rConj c) (rConjs cs)

  rWhere : WhereClause p -> Reads
  rWhere NoWhere = None
  rWhere (WhereExpr (c ::: cs)) = Both (rConj c) (rConjs cs)

  rDml : DmlWhere p -> Reads
  rDml DmlNoWhere = None
  rDml (DmlWhereExpr (c ::: cs)) = Both (rConj c) (rConjs cs)

  rItemExpr : ItemExpr p -> Reads
  rItemExpr (ItemPlain e) = rExpr e
  rItemExpr (ItemMark q) = rSelect q
  rItemExpr (ItemNot x) = rItemExpr x
  rItemExpr (ItemAnd a b) = Both (rItemExpr a) (rItemExpr b)
  rItemExpr (ItemOr a b) = Both (rItemExpr a) (rItemExpr b)
  rItemExpr (ItemCase ((c, v) ::: ws) e) = Both (Both (rItemExpr c) (rItemExpr v)) (Both (rItemWhens ws) (rItemExpr e))

  rItemWhens : List (ItemExpr p, ItemExpr p) -> Reads
  rItemWhens [] = None
  rItemWhens ((c, v) :: rest) = Both (Both (rItemExpr c) (rItemExpr v)) (rItemWhens rest)

  rItem : SelectItem p -> Reads
  rItem (SelectExpr e _) = rExpr e
  rItem (SelectTerm i _) = rItemExpr i
  rItem SelectStar = None

  rItems : List (SelectItem p) -> Reads
  rItems [] = None
  rItems (i :: is) = Both (rItem i) (rItems is)

  rFrom : FromItem p -> Reads
  rFrom (FromTable _ _) = None
  rFrom (FromCte _ _) = None
  rFrom (FromSubquery NonLateral q _) = rSelect q
  rFrom (FromSubquery Lateral q _) = LeftOf (rSelect q)
  rFrom (FromUnnest (a ::: as) _ _) = LeftOf (Both (rExpr a) (rExprs as))
  rFrom (FromSnapshotXip s _ _) = LeftOf (rExpr s)
  rFrom (FromOwnedOutside _ _ _) = None
  rFrom (FromLargeObjects _ _ _) = None
  rFrom (FromInstallerRole _ _ _) = None
  rFrom (FromUnadministered n _ _) = LeftOf (rExpr n)
  rFrom (FromExtensionsAbsent _ _ _ _) = None
  rFrom (FromInstalled _ as _ _) = LeftOf (rExprs as)
  rFrom (FromRowsFrom _ as _) = LeftOf (rExprsV as)
  rFrom (FromJoin (InnerJoin on) l r) = Joined (aliasesOf l) (rFrom l) (aliasesOf r) (rFrom r) (rExpr on)
  rFrom (FromJoin CrossJoin l r) = Joined (aliasesOf l) (rFrom l) (aliasesOf r) (rFrom r) None

  rFroms : List (FromItem p) -> Reads
  rFroms [] = None
  rFroms (f :: fs) = Item (aliasesOf f) (rFrom f) (rFroms fs)

  ||| A SELECT block: its FROM list, then its terms in the scope its FROM binds.
  rCore : SelectCore p -> Reads
  rCore (MkSelectCore _ (i ::: is) fr wh gb hv) =
    Both (Fresh (rFroms fr))
         (Binds (aliasesOfAll fr) (Both (rItem i) (Both (rItems is) (Both (rWhere wh) (Both (rExprs gb) (rHaving hv))))))

  rHaving : HavingClause p -> Reads
  rHaving NoHaving = None
  rHaving (HavingExpr e) = rExpr e

  rCores : List (SelectCore p) -> Reads
  rCores [] = None
  rCores (c :: cs) = Both (rCore c) (rCores cs)

  rLimit : LimitClause p -> Reads
  rLimit NoLimit = None
  rLimit (LimitExpr e) = rExpr e

  ||| WITH entries: each body in the scopes around its statement, never that statement's FROM.
  rCtes : List (Cte p) -> Reads
  rCtes [] = None
  rCtes (MkCte _ _ _ b :: cs) = Both (rBody b) (rCtes cs)
  rCtes (MkLockCte _ (i ::: is) fr wh (MkOrderItem oe _ ::: os) _ _ :: cs) =
    Both (Both (Fresh (rFroms fr))
               (Binds (aliasesOfAll fr) (Both (rItem i) (Both (rItems is) (Both (rWhere wh) (Both (rExpr oe) (rOrder os)))))))
         (rCtes cs)

  rBody : SqlBody p -> Reads
  rBody (BodySelect q) = rSelect q
  rBody (BodyInsert q) = rInsert q
  rBody (BodyUpdate q) = rUpdate q
  rBody (BodyDelete q) = rDelete q

  ||| A SELECT: a single block's ORDER BY and LIMIT read its FROM; a union's read only its output labels.
  rSelect : SelectStmt p -> Reads
  rSelect (MkSelectStmt cs (BodySingle c) os l _) =
    Both (rCtes cs) (Both (rCore c) (Binds (aliasesOfCore c) (Both (rOrder os) (rLimit l))))
  rSelect (MkSelectStmt cs (BodyUnion _ c (d ::: ds)) os l _) =
    Both (rCtes cs) (Both (rCore c) (Both (rCore d) (Both (rCores ds) (Both (rOrder os) (rLimit l)))))

  rSets : List (SetAssign p) -> Reads
  rSets [] = None
  rSets (MkSetAssign _ e :: rest) = Both (rExpr e) (rSets rest)

  rReturning : ReturningClause p -> Reads
  rReturning NoReturning = None
  rReturning (ReturningItems DefaultReturningAliases (i ::: is)) = Both (rItem i) (rItems is)
  rReturning (ReturningItems (CustomReturningAliases o n) (i ::: is)) = Binds (o :: n :: Nil) (Both (rItem i) (rItems is))

  rRowsReturning : RowsReturning p -> Reads
  rRowsReturning NoRowsReturned = None
  rRowsReturning (ReturningRows (i ::: is)) = Both (rItem i) (rItems is)

  rRow : List1 (SqlExpr p NotNull) -> Reads
  rRow (e ::: es) = Both (rExpr e) (rExprs es)

  rRows : List (List1 (SqlExpr p NotNull)) -> Reads
  rRows [] = None
  rRows (r :: rs) = Both (rRow r) (rRows rs)

  rConflict : OnConflict p -> Reads
  rConflict NoConflict = None
  rConflict (ConflictNothing _) = None
  rConflict ConflictSkip = None
  rConflict (ConflictDoSelect _ _) = None
  rConflict (ConflictUpdate _ (MkSetAssign _ e ::: ss) wh) = Both (rExpr e) (Both (rSets ss) (rWhere wh))

  rSource : InsertSource p -> Reads
  rSource (InsertValues (r ::: rs)) = Both (rRow r) (rRows rs)
  rSource (InsertSelect q) = rSelect q

  ||| An INSERT: its source reads nothing of its target; ON CONFLICT and RETURNING read the target.
  rInsert : InsertStmt p -> Reads
  rInsert (MkInsertStmt cs _ a _ src oc ret) =
    Both (rCtes cs) (Both (rSource src) (Binds (a :: Nil) (Both (rConflict oc) (rRowsReturning ret))))

  rUpdate : UpdateStmt p -> Reads
  rUpdate (MkUpdateStmt cs _ a (MkSetAssign _ e ::: ss) fr wh ret) =
    Both (rCtes cs) (Both (Fresh (rFroms fr))
      (Binds (a :: aliasesOfAll fr) (Both (rExpr e) (Both (rSets ss) (Both (rDml wh) (rReturning ret))))))

  rDelete : DeleteStmt p -> Reads
  rDelete (MkDeleteStmt cs _ a us wh ret) =
    Both (rCtes cs) (Both (Fresh (rFroms us)) (Binds (a :: aliasesOfAll us) (Both (rDml wh) (rRowsReturning ret))))

||| The aliases `r` names that no scope of `env` (innermost first) binds, `left` the FROM items to the left of where it
||| stands.
strays : List (List SqlIdent) -> List SqlIdent -> Reads -> List SqlIdent
strays _ _ None = Nil
strays env _ (Ref a) = if any (elem a) env then Nil else a :: Nil
strays env left (Both a b) = cat (strays env left a) (strays env left b)
strays env _ (Binds as r) = strays (as :: env) Nil r
strays env left (LeftOf r) = strays (left :: env) Nil r
strays env _ (Fresh r) = strays env Nil r
strays env left (Item as r rest) = cat (strays env left r) (strays env (cat left as) rest)
strays env left (Joined al l ar r on) =
  cat (strays env left l) (cat (strays env (cat left al) r) (strays (cat al ar :: env) Nil on))

||| Every alias a column reference of the statement names where no FROM scope enclosing it binds it, in tree order:
||| none for a statement PostgreSQL parses. A statement standing alone (a planned query, a CTE's body, a subquery) is
||| closed: it reads no scope around it.
export
strayAliases : SelectStmt p -> List SqlIdent
strayAliases q = strays Nil Nil (rSelect q)

||| The same of a statement body of any kind.
export
strayAliasesOf : SqlBody p -> List SqlIdent
strayAliasesOf b = strays Nil Nil (rBody b)
